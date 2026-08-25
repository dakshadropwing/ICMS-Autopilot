<?php 
include('../connection.php');@session_start();
					/*****Table shows only when update button would be clicked ******/
					 $ano=$_REQUEST['awbno'];
			       	 $from=$_REQUEST['fromdat'];
					 $fr = explode("-", $from);
					 $fromd=$fr['2'].'-'.$fr['1'].'-'.$fr['0'];
					 $toda=$_REQUEST['todat'];
					  $tod = explode("-", $toda);
					$todate=$tod['2'].'-'.$tod['1'].'-'.$tod['0'];
					
						$search = "SELECT shd.* FROM `t_ship_details` as shd  ";
				
				//$search = "select pa.*,cu.*,shd.* from t_payment AS pa LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=pa.f_compname LEFT JOIN t_ship_details AS shd ON shd.	f_awb_no=pa.f_awbno where pa.f_paid!='' and f_paymode='Cash'";
				
				   // $search = "select * from t_payment where 1";
					if($ano!='')
					{
					$search=$search."  where shd.f_awb_no='$ano'";
					}
					
					elseif($fromd!="--" && $todate=="--" )
					{
					$search=$search." where shd.f_booking_date >='$fromd'";
					}
					elseif($fromd!='--' && $todate!='--')
					{
					$search=$search." where shd.f_booking_date BETWEEN '$fromd' and '$todate' ";
					}
					elseif($todate!="--" && $fromd=="--" )
					{
					$search=$search." where shd.f_booking_date<='$todate' " ;
					}
					
					elseif($fromd=="--" && $todate=="--" && $ano=='')
					{  
					 $search=$search."where 1=2 ";
					}
					$search_qry=mysql_query($search);
					$_SESSION['qry1'] = $search;
					@$rw=mysql_num_rows($search_qry);
					/*if($rw!="0")
					{*/
  					?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<link href="stylesheet.css" rel="stylesheet" type="text/css">
     <script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('mas');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=1400,height=800,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
</head>
<body>
<table width="100%" border="0" cellspacing="0" cellpadding="0" id="mas">
  <tr>
    <td align="center" valign="top"><table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;" >
  <tr>
    <td height="180" colspan="12" align="center" valign="top"><img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center"><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
	  </span> </td>
  </tr>
  <tr>
    <td height="30" colspan="12" align="center" valign="top" class="formtxt"><hr/></td>
    </tr>
  <tr>
    <td width="8%" align="center" valign="top" class="formtxt">Sl.No</td>
    <td width="8%" align="center" valign="top" class="formtxt">Company</td>
    <td width="7%" height="30" align="center" valign="top" class="formtxt">Awb No</td>
    <td width="9%" height="30" align="center" valign="top" class="formtxt">Origin</td>
    <td width="11%" height="30" align="center" valign="top" class="formtxt">Destination</td>
    <td width="7%" height="30" align="center" valign="top" class="formtxt">Package</td>
    <td width="8%" align="center" valign="top" class="formtxt">Weight</td>
    <td width="8%" height="30" align="center" valign="top" class="formtxt">Booking Date</td>
    <td width="10%" align="center" valign="top" class="formtxt">Consinee Name</td>
    <td width="11%" align="center" valign="top" class="formtxt">Vendor</td>
    <td width="11%" align="center" valign="top" class="formtxt">Weight</td>
    <td width="10%" align="center" valign="top" class="formtxt">Total</td>
  </tr>
  <?php
			
			    $tt=1;
				while($rows=mysql_fetch_array($search_qry))
				{				
		        $ttt=$tt++;
				$aa=$rows['f_awb_no'];
				//$company=$rows['f_company'];
				$result2=mysql_query("select *from t_cust_details where f_cust_id='".$rows['f_company']."' ");
				$row2=mysql_fetch_array($result2);
				$comp=$row2['f_comp_name'];
				$ori=$rows['f_origin'];
				$dest=$rows['f_destination'];
				$charg=$rows['f_charged_weight'];
				$dat=$rows['f_booking_date'];
				$pac=$rows['f_stuff_type'];
				$cons=$rows['f_consignee_name'];
				$vender=$rows['f_vendornam'];	
			    $s="select f_vendor from t_vendor_details where f_vendor_id='".$vender."'"; 
				$reg=mysql_query($s);
				$row=mysql_fetch_array($reg);
				$ven3=$row['f_vendor'];
				$wei=$rows['f_charged_weight'];
				$tot=$rows['f_total_amount'];
			    $cid=$rows['f_ship_id'];
				$ra=$rows['f_rateby'];
			?>
  <tr>
    <td align="center" valign="middle" class="tttxppp"><?php echo $ttt;?></td>
    <td align="center" valign="middle" class="tttxppp"><?php echo $comp;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $aa;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ori;?></td>
    <?php
												       if($ra=="Zone")
													   {
													      
													       $sel = "select * from t_zone_country where f_conid='$dest'";
														   $fet = mysql_query($sel);
														   $fetc = mysql_fetch_array($fet);
														   $sr=$fetc['f_zocountry'];
												              
												     }
                                                       elseif($ra=="Special")
													   {
													      
													       $sel1 = "select * from t_country where f_counid='$dest'";
														   $fet1 = mysql_query($sel1);
														   $fetc1 = mysql_fetch_array($fet1); 
														   $sr=$fetc1['f_country']; 
														  } 
														  ?>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $sr;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $pac;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $charg;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $dat;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $cons;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ven3;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $wei;?></td>
    <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $tot;?></td>
  </tr>
  <?php
			
			}
			?>
             <tr><td colspan="12" align="center"><?php if($rw<1) { echo "No Records Found"; } ?></td></tr>
</table></td>
  </tr>
  
  <!--<tr>
    <td height="30" align="center" valign="middle"><?php
                        /*}
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }*/
                                                ?></td>
  </tr>-->
 
</table>

<input type="submit" name="print" id="print" value="Print" onClick="CallPrint();" />
<input type="submit" name="back" id="back" value="Back" onClick="javascript: history.go(-1)" /> 
<a href="master_excel.php"><input type="button" name="but" id="but" value="Excel" /></a>
</body>
</html>
