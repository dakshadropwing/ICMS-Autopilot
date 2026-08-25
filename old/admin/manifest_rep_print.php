 <script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('manif');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=1400,height=800,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                       
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
<?php 
					/*****Table shows only when update button would be clicked ******/
				include('../connection.php');	
					$name=$_REQUEST['vnam'];
					 $ano=$_REQUEST['awbno'];
					$fromdate=$_REQUEST['fromdat'];
					$fromd = implode('-', array_reverse(explode('-', $fromdate)));
					$tod=$_REQUEST['todat'];
					$todate=implode('-', array_reverse(explode('-', $tod)));
					
					
					
					/*$search = "select ma.* from t_manifest AS ma ";
					
					if($ano!='')
					{
					$search=$search." where ma.f_manno='$ano'";
					}
					elseif($fromd!="" && $todate=="")
					{
					
					$search=$search."where ma.f_madate>='$fromd'";
					}
					elseif($todate!="" && $fromd=="")
					{
					$search=$search."where ma.f_madate<='$todate'";
					}
					elseif($fromd!='' && $todate!='')
					{
					 $search=$search." where ma.f_madate BETWEEN '$fromd' and '$todate'";
					}					
					elseif($fromd!='' && $todate!='' && $name!='')
					{
					$search=$search." where ma.f_madate BETWEEN '$fromd' and '$todate' and ma.f_vendorname=(select f_vendor from t_vendor_details where f_vendor_id='$name') and sh.f_manifest='$ano'";
					}
					
					elseif($name!='')
					{
					echo $search=$search." where ma.f_vendorname=(select f_vendor from t_vendor_details where f_vendor_id='$name')";
					}
					elseif($fromd=="" && $todate=="" && $name==""){  $search=$search."Record is not found";}*/
					 
					/*$search = "select sh.*,man.*,cu.* from t_ship_details AS sh LEFT JOIN t_manifest AS man ON sh.f_vendornam=man.f_custno LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_customer where sh.f_customer!=''";*/
					
					//$search ="select sh.*,ve.*,cu.*,ma.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id LEFT JOIN t_cust_details AS cu ON sh.f_customer=cu.f_cust_id LEFT JOIN t_manifest AS ma ON sh.f_manifest_no = ma.f_manno  where sh.f_customer!=''";
					
					 $search = "select sh.*,ma.*,con.*,cu.*,ve.* from t_ship_details AS sh LEFT JOIN t_manifest AS ma ON sh.f_manifest=ma.f_manno LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination LEFT JOIN t_cust_details AS cu ON cu.f_cust_id=sh.f_company LEFT JOIN t_vendor_details AS ve ON ve.f_vendor_id=sh.f_vendornam where sh.f_ship_id !='' and f_manifest!=''";
					
					if($ano!='')
					{
					$search=$search." and sh.f_manifest='$ano'";
					}
					elseif($fromd!="" && $todate=="")
					{
					
					$search=$search."and ma.f_madate>='$fromd'";
					}
					elseif($todate!="" && $fromd=="")
					{
					
					$search=$search."and ma.f_madate<='$todate'";
					}
					elseif($fromd!='' && $todate!='')
					{
					 $search=$search." and ma.f_madate BETWEEN '$fromd' and '$todate'";
					}					
					elseif($fromd!='' && $todate!='' && $name!='')
					{
					$search=$search." and ma.f_madate BETWEEN '$fromd' and '$todate' and sh.f_vendornam='$name' and sh.f_manifest='$ano'";
					}
					
					elseif($name!='')
					{
					 $search=$search." and sh.f_vendornam='$name'";
					}
					
					elseif($fromd=="" && $todate=="" && $name==""){  $search=$search." and 1=2 ";}
					//echo $search;
					$search_qry = mysql_query($search);
					
					@session_start();
					
					$_SESSION['qry5'] = $search;
					
					@$rw=mysql_num_rows($search_qry);
					/*if($rw>0)
					{*/
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css">

<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<table width="100%" border="0" cellspacing="0" cellpadding="0" id="manif">
  <tr>
    <td align="center" valign="top"><table width="98%" border="0" align="center" cellpadding="0" cellspacing="0" style="border:1px solid #cccccc;" >
      <tr>
        <td height="180" colspan="12" align="center" valign="top" class="formtxt"><img src="images/new_ico/logo_1.jpg" alt="" width="202" height="65" align="center">
        <br />
        <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
        </span>        </td>
      </tr>
      <tr>
        <td height="30" colspan="12" align="center" valign="top" class="formtxt"><hr/></td>
        </tr>
      <tr>
        <td width="6%" align="center" valign="top" class="formtxt">Sl.No</td>
        <td width="6%" align="center" valign="top" class="formtxt">Awb No</td>
        <td width="8%" align="center" valign="top" class="formtxt">Manifest No</td>
        <td width="9%" height="30" align="center" valign="top" class="formtxt">Company</td>
        <td width="10%" height="30" align="center" valign="top" class="formtxt">Origin</td>
        <td width="10%" height="30" align="center" valign="top" class="formtxt">Destination</td>
        <td width="9%" height="30" align="center" valign="top" class="formtxt">Package</td>
        <td width="10%" height="30" align="center" valign="top" class="formtxt">Booking Date</td>
        <td width="11%" align="center" valign="top" class="formtxt">Consinee Name</td>
        <td width="9%" align="center" valign="top" class="formtxt">Vendor</td>
        <td width="8%" align="center" valign="top" class="formtxt">Weight</td>
        <td width="10%" align="center" valign="top" class="formtxt">Total</td>
      </tr>
      <?php
			
			    $ss=1;
				while($rows=mysql_fetch_array($search_qry))
			{				
		        $sss=$ss++;
				$aa=$rows['f_awb_no'];
				$invoi=$rows['f_manno'];
				/*$result2=mysql_query("select * from t_ship_details where f_manifest='".$invoi."'");
				while($row2=mysql_fetch_array($result2))
				{
				$company=$row2['f_company'];
				$result3=mysql_query("select *from t_cust_details where f_cust_id='".$company."' ");
				$row3=mysql_fetch_array($result3);*/
				$comp=$rows['f_comp_name'];
				$ori=$rows['f_origin'];
				$dest=$rows['f_destination'];
				$charg=$rows['f_charged_weight'];
				$dat=$rows['f_booking_date'];
				$pac=$rows['f_stuff_type'];
				$cons=$rows['f_consignee_name'];
				$tot=$rows['f_total_amount'];
				// $cid=$rows['f_ship_id'];
				
				/*$vender=$rows['f_vendorname'];	
			    $s="select f_vendor from t_vendor_details where f_vendor_id='".$vender."'"; 
				$reg=mysql_query($s);
				while($row=mysql_fetch_array($reg))
				{*/
				$ven3=$rows['f_vendor'];
				//}
				/*$company=$row2['f_company'];
				$result3=mysql_query("select *from t_cust_details where f_cust_id='".$company."' ");
				$row3=mysql_fetch_array($result3);
				$comp=$row3['f_comp_name'];
				$ori=$row2['f_origin'];
				$dest=$row2['f_destination'];
				$charg=$row2['f_charged_weight'];
				$dat=$row2['f_booking_date'];
				$pac=$row2['f_stuff_type'];
				$cons=$row2['f_consignee_name'];
				$tot=$row2['f_total_amount'];
				 $cid=$row2['f_ship_id'];
				}
				$vender=$rows['f_vendorname'];	
			    $s="select f_vendor from t_vendor_details where f_vendor_id='".$vender."'"; 
				$reg=mysql_query($s);
				while($row=mysql_fetch_array($reg))
				{
				$ven3=$row['f_vendor'];
				}
				*/
				//$wei=$rows['f_charged_weight'];
				
			    $cid=$rows['f_ship_id'];
				$ra=$rows['f_rateby'];
			?>
      <tr>
        <td align="center" valign="middle" class="tttxppp"><?php echo $sss;?></td>
        <td align="center" valign="middle" class="tttxppp"><?php echo $aa;?></td>
        <td align="center" valign="middle" class="tttxppp"><?php echo $invoi;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $comp;?></td>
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
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $dat;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $cons;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $ven3;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $charg;?></td>
        <td height="30" align="center" valign="middle" class="tttxppp"><?php echo $tot;?></td>
      </tr>
      <?php
			
			}
			?>
             <tr><td colspan="12" align="center"><?php if($rw<1) { echo "No Records Found"; } ?></td></tr>
    </table></td>
  </tr>
  
 <!-- <tr>
    <td height="30" align="center" valign="middle">
    <?php
                        /*}
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }*/
                                                ?></td>
  </tr>-->
  
</table>

<input type="submit" name="print" id="print" value="Print" onclick="CallPrint();" />
<input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" /><a href="manifest_excel.php"><input type="submit" name="ece3" id="ece3" value="Excel"/></a>
