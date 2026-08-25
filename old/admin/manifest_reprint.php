<?php
@session_start();
include('../connection.php');
  $awbno=$_REQUEST['awbno'];
  $qryy="select sh.*,ve.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id where f_manifest='$awbno'";						
	$qrr1=mysql_query($qryy);
	$_SESSION['qryy'] =  $qryy;
	$ress1=mysql_fetch_array($qrr1);
	$ve=$ress1['f_vendor'];
	$fl=$ress1['f_fuel'];
	
	$qryye="select * from t_manifest where f_manno ='$awbno'";						
	$qrrs1=mysql_query($qryye);
	$_SESSION['qrye'] = $qryye;
	$ressr1=mysql_fetch_array($qrrs1);
	$dc=$ressr1['f_totdocs'];
	$ndc=$ressr1['f_totndocs'];
	$twt=$ressr1['f_totweit'];
	$manf=$ressr1['f_manno'];
?>
<style type="text/css">
<!--
.style5 {font-size: 18px}
-->
</style>
<script type="text/javascript" language="javascript">
       function CallPrint()
       {         
	  // alert("very bad");                                                                           
         var answer = confirm("Do You Want to Print The Case?");
         if (answer)
         {                                                                          
                 var prtContent = document.getElementById('madhavan');                                                                          
                 var WinPrint = window.open('','','left=0,top=0,width=900,height=700,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
 <?php
                        
	//$qry = "select sh.*,ve.*,de.*,aw.* from t_ship_details AS sh LEFT JOIN  t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id LEFT JOIN t_dest_new AS de ON de.f_did=sh.f_destination LEFT JOIN t_booknumber AS aw ON aw.f_bookid=sh.f_awb_no where de.f_did=sh.f_destination";	
	// $qry="select sh.*,con.* from t_ship_details AS sh LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where f_vendornam='$cid'";		
	$qry="select sh.*,ve.* from t_ship_details AS sh LEFT JOIN t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id where f_manifest='$awbno'";						
	$qr1=mysql_query($qry);
	$_SESSION['qryb'] = $qry;
	$rw=mysql_num_rows($qr1);
?>        
 <link href="stylesheet.css" rel="stylesheet" type="text/css" />
<table align="center" width="80%" cellpadding="0" cellspacing="0">
            <tr>
                <td align="left" valign="middle"><table width="100%" border="0" align="left" cellpadding="0" cellspacing="0" bordercolor="#000000" id="madhavan">
                  <tr><td align="left" valign="middle"><table align="left" width="100%" cellpadding="0" cellspacing="0"><tr><td width="45%">
                <table width="1051" border="1" align="center" cellpadding="1" cellspacing="1" bordercolor="#000000" id="madhavan2">
                  <tr>
                    <td colspan="7" align="left" valign="middle">
                    <table width="100%" border="0" align="left" cellpadding="0" cellspacing="0" bordercolor="#000000">
                        <tr>
                          <td colspan="6" align="center" valign="middle"><img src="images/new_ico/logo_1.jpg" /><br/>
<span class="formtxt">            1A/1,IST FLOOR,RAM MANSION<br />
   	          363,PANTHEON ROAD<br />
   	          NEAR CO OPTEX<br />
   	          EGMORE CHENNAI-600008<br />
   	          PH:43508196/45508124<br />
</span></td>
                        </tr>
                        <tr>
                          <td height="30" colspan="6" align="center" valign="middle"><hr/></td>
                        </tr>
                        <tr>
                          <td height="30" colspan="6" align="center" valign="middle"><strong>MANIFEST REPORT</strong></td>
                        </tr>
                        <tr>
                          <td>&nbsp;</td>
                          <td>&nbsp;</td>
                          <td width="18%">&nbsp;</td>
                          <td align="left" valign="middle">&nbsp;</td>
                          <td>&nbsp;</td>
                        </tr>
                        <tr>
                          <td width="3%">&nbsp;</td>
                          <td width="23%" height="30"><span class="style5">Vendor Name</span></td>
                          <td><?php echo $ve; ?></td>
                          <td width="11%" align="left" valign="middle"><span class="style5">Manifest No</span></td>
                          <td width="45%"><?php echo  $awbno;?></td>
                        </tr>
                        <tr>
                          <td>&nbsp;</td>
                          <td height="30">&nbsp;</td>
                          <td>&nbsp;</td>
                          <td align="left" valign="middle"><span class="style5">Date</span></td>
                          <td><?php echo date("d-m-Y");?></td>
                        </tr>
                        <tr>
                          <td height="30" colspan="5">&nbsp;</td>
                        </tr>
                      </table>                    </td>
                      </tr>
                  <tr bgcolor="#CCCCCC">
                    <td width="122" height="30" align="left" valign="middle"><span class="style5">SL.No</span></td>
                    <td width="122" height="30" align="left" valign="middle"><span class="style5">Awb</span></td>
                    <td width="122" align="left" valign="middle"><span class="style5">Origin</span></td>
                    <td width="175" align="left" valign="middle"><span class="style5">Destination</span></td>
                    <td width="122" align="left" valign="middle"><span class="style5">Weight</span></td>
                    <td width="175" align="left" valign="middle"><span class="style5">Package Type</span></td>
                    <td width="175" align="left" valign="middle"><span class="style5">No of Pieces</span></td>
                  </tr>
                  <?php  $m=1;
                                while($res1=mysql_fetch_array($qr1))
                                {  $s=$m++;
                                
									$awb=$res1['f_awb_no'];
									$ori=$res1['f_origin'];
									$dest=$res1['f_destination'];	
									$weit=$res1['f_actual_weight'];
									$styp=$res1['f_stuff_type'];
									$pieces=$res1['f_pieces'];		
									$ra=$res1['f_rateby'];  
										?>
                  <tr>
                    <td align="left" valign="middle"><?php echo $s;?></td>
                    <td align="left" valign="middle"><?php echo $awb;?></td>
                    <td height="30" align="left" valign="middle"><?php echo $ori;?></td>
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
                    <td align="left" valign="middle"><?php echo $sr;?></td>
                    <td align="left" valign="middle"><?php echo $weit;?></td>
                    <td align="left" valign="middle"><?php echo $styp;?></td>
                    <td align="left" valign="middle"><?php echo $pieces;?></td>
                  </tr>
                  <?php 
                                }
                            ?>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle">&nbsp;</td>
                    <td align="left" valign="middle" colspan="2">&nbsp;</td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="left" valign="middle">&nbsp;</td>
                    <td height="30" colspan="2" align="left" valign="middle"><span class="formtxt style5">Total Doc's =<?php echo $dc;  ?></span></td>
                    <td align="left" valign="middle" colspan="2"><span class="style5"><span class="formtxt">Total Non-Doc's =<?php echo $ndc;  ?></span></span></td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">Total Weight =<?php echo $twt;?></td>
                  </tr>
                  <tr>
                    <td align="right" valign="middle" colspan="3">&nbsp;</td>
                    <td height="40" colspan="2">&nbsp;</td>
                    <td height="40" colspan="2">&nbsp;</td>
                  </tr>
                  <tr>
                    <td align="right" valign="middle" colspan="3">&nbsp;</td>
                    <td height="30" colspan="2" align="center" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Checked By</td>
                    <td colspan="2" align="center" valign="middle" style="font-family:Arial, Helvetica, sans-serif; font-size:12px; font-weight:600;">Recieved By</td>
                  </tr>
                  <tr>
                    <td height="50" colspan="7" align="center" valign="middle">If in discrepancy in bill please intimate us with in two days from recipt of bill after no claim accepted.</td>
                  </tr>
                </table></td>
                                    </tr>
                </table>
                             </table>
              </td>
        </tr>   
                    	
    </table>
<input type="submit" name="print" id="print" value="Print" onclick="CallPrint();" />
<input type="submit" name="back" id="back" value="Back" onclick="javascript: history.go(-1)" />
<a href="manifest_excel1.php"><input type="submit" name="ece3" id="ece3" value="Excel"/></a>
