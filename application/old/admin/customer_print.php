<?php 
include('../connection.php');
@session_start();
					/*****Table shows only when update button would be clicked ******/
								        
			       	$fromdate=$_REQUEST['frodt'];
					$fromd = implode('-', array_reverse(explode('-', $fromdate)));
					$tod=$_REQUEST['todatt'];
                    $todate=implode('-', array_reverse(explode('-', $tod)));
					$search = "select * from t_cust_details ";
					if($fromd!="" && $todate=="")
					{
					
						 $search=$search." where f_agree_date >='$fromd'";
					}
					elseif($todate!="" && $fromd=="")
					{
					
						 $search=$search." where f_agree_date >='$todate'";
					}
					elseif($fromd!="" && $todate!="")
					{
						 $search=$search." where f_agree_date BETWEEN '$fromd' and '$todate'";
					}
					elseif($fromd=="" && $todate=="")
					{ 
						 $search=$search." where 1=2 ";
					 }
					
					//echo $search;
					$search_qry=mysql_query($search);
					$_SESSION['qry2'] = $search;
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
                 var prtContent = document.getElementById('cus');                                                                          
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

                    <table width="100%" border="0" align="center" cellpadding="0" cellspacing="0" id="cus">
                      <tr>
                        <td align="center" valign="top"><table width="98%" border="0" align="center" cellpadding="0" cellspacing="0"  style="border:1px #666666 solid;">
  <td height="180" colspan="9" align="center" valign="top" class="formtxt"><img src="images/new_ico/logo_1.jpg" width="202" height="65" align="center"><br />
	  <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
                                363,PANTHEON ROAD<br>
                                NEAR CO OPTEX<br>
                                EGMORE CHENNAI-600008<br>
                                PH:43508196/45508124<br>
	  </span> </td>
  </tr><tr>
    <td height="30" colspan="9" align="center" valign="top" class="formtxt"><hr/></td>
  </tr>
  <tr>
    <td width="164" align="center" valign="top" class="formtxt">Sl.No</td>
    <td width="164" height="30" align="center" valign="top" class="formtxt">Customer</td>
    <td width="166" height="30" align="center" valign="top" class="formtxt">Company</td>
    <td width="207" height="30" align="center" valign="top" class="formtxt">Address</td>
    <td width="237" height="30" align="center" valign="top" class="formtxt">Phone</td>
    <td width="261" height="30" align="center" valign="top" class="formtxt">Mail</td>
    <td width="191" height="30" align="center" valign="top" class="formtxt">Agreement Date</td>
    <td width="158" align="center" valign="top" class="formtxt">Valid from</td>
    <td width="134" align="center" valign="top" class="formtxt">Valid Upto</td>
    <!--<td width="13%" align="center" valign="top" class="formtxt">View</td>-->
  </tr>
  <?php
			
			    $rr=1;
				while($rows=mysql_fetch_array($search_qry))
				{	
				extract($rows);	
				$rrr=$rr++;
				$cuname=$rows['f_cust_name'];
				$company=$rows['f_comp_name'];
				$addr=$rows['f_address'];
				$pho=$rows['f_phone'];
				$mail=$rows['f_mail'];
				$dat=$rows['f_agree_date'];
				$valup=$rows['f_valid_from'];
				$valto=$rows['f_valid_upto'];
			     $cid=$rows['f_cust_id'];
			?>
  <tr>
    <td width="164" align="center" valign="middle" class="tttxppp"><?php echo $rrr;?></td>
    <td width="164" height="30" align="center" valign="middle" class="tttxppp"><?php echo $cuname;?></td>
    <td width="166" height="30" align="center" valign="middle" class="tttxppp"><?php echo $company;?></td>
    <td width="207" height="30" align="center" valign="middle" class="tttxppp"><?php echo $addr;?></td>
    <td width="237" height="30" align="center" valign="middle" class="tttxppp"><?php echo $pho;?></td>
    <td width="261" height="30" align="center" valign="middle" class="tttxppp"><?php echo $mail;?></td>
    <td width="191" height="30" align="center" valign="middle" class="tttxppp"><?php echo $dat;?></td>
    <td width="158" height="30" align="center" valign="middle" class="tttxppp"><?php echo $valup;?></td>
    <td width="134" height="30" align="center" valign="middle" class="tttxppp"><?php echo $valto;?></td>
    <?php /*?><td height="30" align="center" valign="middle"><a href="customer_report1.php?id=<?php echo $cid; ?>" class="gr" >View</a></td><?php */?>
  </tr>
  <?php
			
			}
			?>  <tr><td colspan="12" align="center"><?php if($rw<1) { echo "No Records Found"; } ?></td></tr>
                        </table></td>
                      </tr>
                      <!--<tr>
                        <td height="30" align="center" valign="top"><?php
                       /* }
						// rw if 
                        else// rw else
                        {
                        echo "No Records Are Found";
                        }*/
                                                ?></td>
                      </tr>-->
                     
                    </table>
</td>
  </tr>
       <tr>
    <td height="30" align="center" valign="middle">&nbsp;</td>
  </tr>
       <tr>
         <td height="30" align="center" valign="middle"><input type="submit" name="print" id="print2" value="Print" onclick="CallPrint();" />
           <input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" />
          <a href="customer_excel.php"><input type="button" name="button2" id="button" value="Excel"></a></td>
       </tr>     
       </table>
       </body>
       </html> 
     
            