<?php
include('../connection.php');
@session_start();

if(isset($_REQUEST['mani_submit']))
{  
 $qry1="select * from t_idgen where f_name='t_manifest'";
  $qr1=mysql_query($qry1);
  $row=mysql_num_rows($qr1);
  $res1=mysql_fetch_array($qr1);
  $id1=$res1['f_id'];
  
  $i_id=$id1+1;  
   $ma = "Mf ".$i_id;  
   $dat=date("d-m-Y"); 
  
  $adrws=isset($_POST['norws'])?$_POST['norws']:'';	
	
	for($i=1;$i<=$adrws;$i++)
	{
	 $cid = $_POST['cid'];
	
	$select="select * from t_manifest where f_vendorname='".$cid."'";
	 $selectqry=mysql_query($select);
	 $selectnum=mysql_num_rows($selectqry);
	 if($selectnum==0){ 
    
	  $qry="select * from t_idgen where f_name='t_mani_id'";
     $qr=mysql_query($qry);
     $res=mysql_fetch_array($qr);
	 $id=$res['f_id'];
	$ge_id=$id+1;
	
  $query33="insert into t_manifest values('".$ge_id."','$ma','$cid','".$_POST['ano_'.$i]."','".$_POST['docs']."','".$_POST['ndocs']."','".$_POST['weittot']."','$dat')";
    $qry=mysql_query($query33);
	mysql_query("update t_idgen set f_id='$ge_id' where f_name='t_mani_id'");
	
	   if($qry)
		{
		  
		  $ans="update t_idgen set f_id='$i_id' where f_name='t_manifest'";
		  $s=mysql_query($ans);
		  
		   $an="update t_ship_details set f_manifest='$ma' where f_vendornam='$cid' AND f_manifest=''";
		  $t=mysql_query($an);
		  
		  $result1 ="Record Inserted successfully";
		   /* @header("location:admin_invoice_details.php?pid=$_REQUEST[pid]");  */ 
	   }   
		else
	   {
		   $result1 ="Record is failed to submit";
	   }
	   
   }
   else
   { 
    $result2 ="This Vendor have the Manifest number";
    }
 }
  
}


?>


<?php
include('../connection.php');


  $vname=$_POST['venname'];
  $fuel=$_POST['fuelch'];
  $amount=$_POST['weittot'];
  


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
                 var WinPrint = window.open('','','left=0,top=0,width=700,height=400,toolbar=0,scrollbars=0,status=0');
                 WinPrint.document.write(prtContent.innerHTML);                                                                          
                 WinPrint.document.close();                                                                          
                 WinPrint.focus();                                                                          
                 WinPrint.print();                                                                          
         }
         }
</script>
 <?php
                        
	//$qry = "select sh.*,ve.*,de.*,aw.* from t_ship_details AS sh LEFT JOIN  t_vendor_details AS ve ON sh.f_vendornam=ve.f_vendor_id LEFT JOIN t_dest_new AS de ON de.f_did=sh.f_destination LEFT JOIN t_booknumber AS aw ON aw.f_bookid=sh.f_awb_no where de.f_did=sh.f_destination";	
	 $qry="select sh.*,con.* from t_ship_details AS sh LEFT JOIN t_country AS con ON con.f_counid=sh.f_destination where f_vendornam='$cid'";						
	$qr1=mysql_query($qry);
	 $_SESSION['qryc'] = $qry;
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
                          <td colspan="6" align="center" valign="middle"><img src="images/new_ico/logo_1.jpg" /> <br />
        <span class="formtxt">	1A/1,IST FLOOR,RAM MANSION<br>
			363,PANTHEON ROAD<br>
			NEAR CO OPTEX<br>
			EGMORE CHENNAI-600008<br>
			PH:43508196/45508124<br>
        </span>    </td>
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
                          <td><?php echo $_POST['venname']; ?></td>
                          <td width="11%" align="left" valign="middle"><span class="style5">Manifest No</span></td>
                          <td width="45%"><?php echo  $ma;?></td>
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
                    <td height="30" colspan="2" align="left" valign="middle"><span class="formtxt style5">Total Doc's =<?php echo $_POST['docs'];  ?></span></td>
                    <td align="left" valign="middle" colspan="2"><span class="style5"><span class="formtxt">Total Non-Doc's =<?php echo $_POST['ndocs'];  ?></span></span></td>
                    <td colspan="2" align="left" valign="middle" class="formtxt style5">Total Weight =<?php echo $amount;?></td>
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
                    <td height="50" colspan="7" align="center" valign="middle">&nbsp;</td>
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
<a href="manfest_genex.php"><input type="submit" name="ec" id="ec" value="Excel" /></a>